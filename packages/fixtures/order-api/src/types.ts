export type Role = "customer" | "admin";

export interface User {
  id: string;
  role: Role;
}

export interface Product {
  id: string;
  name: string;
  priceCents: number;
  inventory: number;
}

export interface OrderItem {
  productId: string;
  quantity: number;
  unitPriceCents: number;
}

export interface Order {
  id: string;
  userId: string;
  items: OrderItem[];
  discountPercent: number;
  totalCents: number;
  createdAt: string;
}

export interface CreateOrderInput {
  userId: string;
  items: Array<{ productId: string; quantity: number }>;
  discountCode?: string;
}
