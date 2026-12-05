import { store } from "../store.js";
import type { CreateOrderInput, Order, OrderItem } from "../types.js";
import { computeTotalCents, discountPercentForCode } from "./pricing.js";

export class OrderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function createOrder(input: CreateOrderInput): Promise<Order> {
  if (!input.userId || typeof input.userId !== "string") {
    throw new OrderError("userId is required", 400);
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new OrderError("items must be a non-empty array", 400);
  }

  const items: OrderItem[] = [];
  for (const line of input.items) {
    if (!line.productId || typeof line.quantity !== "number" || line.quantity <= 0) {
      throw new OrderError("invalid line item", 400);
    }
    const product = store.products.find((p) => p.id === line.productId);
    if (!product) {
      throw new OrderError(`unknown product ${line.productId}`, 404);
    }
    if (product.inventory < line.quantity) {
      throw new OrderError(`insufficient inventory for ${line.productId}`, 409);
    }
    items.push({
      productId: product.id,
      quantity: line.quantity,
      unitPriceCents: product.priceCents,
    });
  }

  // Reserve inventory atomically relative to this in-memory store.
  for (const line of items) {
    const product = store.products.find((p) => p.id === line.productId);
    if (!product || product.inventory < line.quantity) {
      throw new OrderError(`insufficient inventory for ${line.productId}`, 409);
    }
    product.inventory -= line.quantity;
  }

  const discountPercent = discountPercentForCode(input.discountCode);
  const totalCents = computeTotalCents(
    items.map((i) => i.unitPriceCents * i.quantity),
    discountPercent,
  );

  const order: Order = {
    id: `ord-${store.orders.length + 1}`,
    userId: input.userId,
    items,
    discountPercent,
    totalCents,
    createdAt: new Date().toISOString(),
  };
  store.orders.push(order);
  return order;
}

export async function getOrder(id: string): Promise<Order | undefined> {
  return store.orders.find((o) => o.id === id);
}

/**
 * Page is 1-based. pageSize defaults to 10.
 * Returns orders for the user (or all if admin listing handled by route).
 */
export function listOrders(options: {
  userId?: string;
  page: number;
  pageSize: number;
}): { items: Order[]; total: number; page: number; pageSize: number } {
  const page = options.page;
  const pageSize = options.pageSize;
  if (!Number.isInteger(page) || page < 1) {
    throw new OrderError("page must be a positive integer", 400);
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new OrderError("pageSize must be between 1 and 100", 400);
  }

  const all = options.userId
    ? store.orders.filter((o) => o.userId === options.userId)
    : store.orders;

  const start = (page - 1) * pageSize;
  const items = all.slice(start, start + pageSize);
  return { items, total: all.length, page, pageSize };
}
