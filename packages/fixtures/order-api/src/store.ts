import type { Order, Product, User } from "./types.js";

export class Store {
  users: User[] = [
    { id: "u-customer", role: "customer" },
    { id: "u-admin", role: "admin" },
  ];

  products: Product[] = [
    { id: "p-apple", name: "Apple", priceCents: 100, inventory: 50 },
    { id: "p-banana", name: "Banana", priceCents: 80, inventory: 40 },
    { id: "p-cherry", name: "Cherry", priceCents: 250, inventory: 20 },
  ];

  orders: Order[] = [];

  reset(): void {
    this.orders = [];
    this.products = [
      { id: "p-apple", name: "Apple", priceCents: 100, inventory: 50 },
      { id: "p-banana", name: "Banana", priceCents: 80, inventory: 40 },
      { id: "p-cherry", name: "Cherry", priceCents: 250, inventory: 20 },
    ];
  }
}

export const store = new Store();
