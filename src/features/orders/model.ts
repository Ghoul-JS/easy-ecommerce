import mongoose, { Schema, type Model } from 'mongoose';

export type OrderStatus = 'pending' | 'paid' | 'rejected' | 'cancelled' | 'expired';

export interface OrderItem {
  slug: string;
  name: string;
  unitPrice: number;
  qty: number;
  image: string;
}

export interface Order {
  userId: string;
  email: string;
  /** Snapshot del precio/nombre al momento de crear la orden (auditable). */
  items: OrderItem[];
  shippingCost: number;
  total: number;
  status: OrderStatus;
  mpPreferenceId?: string;
  mpPaymentId?: string;
  /** Poblados por mongoose gracias a `timestamps: true`. */
  createdAt?: Date;
  updatedAt?: Date;
}

const orderSchema = new Schema<Order>(
  {
    userId: { type: String, required: true },
    email: { type: String, required: true },
    items: {
      type: [
        new Schema<OrderItem>(
          {
            slug: { type: String, required: true },
            name: { type: String, required: true },
            unitPrice: { type: Number, required: true, min: 0 },
            qty: { type: Number, required: true, min: 1, validate: Number.isInteger },
            image: { type: String, required: true },
          },
          { _id: false },
        ),
      ],
      required: true,
      validate: [(v: OrderItem[]) => v.length > 0, 'La orden debe tener ítems'],
    },
    shippingCost: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['pending', 'paid', 'rejected', 'cancelled', 'expired'],
      default: 'pending',
    },
    mpPreferenceId: { type: String },
    mpPaymentId: { type: String },
  },
  { timestamps: true },
);

// Historial por usuario, más reciente primero.
orderSchema.index({ userId: 1, createdAt: -1 });

// Reuse the model across HMR reloads to avoid OverwriteModelError.
export const OrderModel: Model<Order> =
  (mongoose.models.Order as Model<Order>) ?? mongoose.model<Order>('Order', orderSchema);
