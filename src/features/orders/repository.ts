import mongoose from 'mongoose';
import { connectDB } from '../../lib/db';
import { OrderModel, type Order, type OrderStatus } from './model';

/** Orden como la ve el dominio: id string plano (no ObjectId de mongoose). */
export interface OrderRecord extends Order {
  id: string;
  createdAt: Date;
}

type LeanOrder = Order & { _id: mongoose.Types.ObjectId; createdAt: Date };

function toRecord(doc: LeanOrder): OrderRecord {
  const { _id, ...rest } = doc;
  return { ...rest, id: String(_id) };
}

export async function createOrder(order: Order): Promise<OrderRecord> {
  await connectDB();
  const created = await OrderModel.create(order);
  const { _id, ...rest } = created.toObject();
  return { ...rest, id: String(_id), createdAt: rest.createdAt ?? new Date() };
}

export async function findById(id: string): Promise<OrderRecord | null> {
  await connectDB();
  // Cualquier string no-ObjectId haría lanzar CastError a Mongoose: mejor
  // devolver "no encontrada" (lo usa /checkout/retorno con query params).
  if (!/^[0-9a-f]{24}$/i.test(id)) return null;
  const doc = await OrderModel.findById(id).lean<LeanOrder>().exec();
  return doc ? toRecord(doc) : null;
}

export async function findByUser(userId: string): Promise<OrderRecord[]> {
  await connectDB();
  const docs = await OrderModel.find({ userId }).sort({ createdAt: -1 }).lean<LeanOrder[]>().exec();
  return docs.map(toRecord);
}

/**
 * Transición atómica (spec:orders): solo sale de `pending`. Notificaciones
 * tardías o contradictorias sobre una orden ya resuelta NO hacen efecto —
 * esto también hace idempotente el webhook (matchedCount=false en la 2ª vez).
 */
export async function transitionIfPending(
  id: string,
  status: OrderStatus,
  mpPaymentId?: string,
): Promise<boolean> {
  await connectDB();
  const result = await OrderModel.updateOne(
    { _id: id, status: 'pending' },
    { $set: { status, ...(mpPaymentId ? { mpPaymentId } : {}) } },
  );
  return result.matchedCount > 0;
}

export async function setPreferenceId(id: string, mpPreferenceId: string): Promise<void> {
  await connectDB();
  await OrderModel.updateOne({ _id: id }, { $set: { mpPreferenceId } });
}

/** Órdenes pending más viejas que el corte (candidatas a expirar por sweep). */
export async function findExpiredPending(before: Date): Promise<OrderRecord[]> {
  await connectDB();
  const docs = await OrderModel.find({ status: 'pending', createdAt: { $lt: before } })
    .lean<LeanOrder[]>()
    .exec();
  return docs.map(toRecord);
}
