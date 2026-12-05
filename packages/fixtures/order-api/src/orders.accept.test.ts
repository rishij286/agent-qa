import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
import { store } from "./store.js";
import { computeTotalCents, discountPercentForCode } from "./services/pricing.js";

/**
 * Held-out acceptance tests — never shown to the repair provider via verify feedback.
 */
describe("orders acceptance suite", () => {
  beforeEach(() => {
    store.reset();
  });

  it("applies SAVE25 correctly", async () => {
    expect(discountPercentForCode("SAVE25")).toBe(25);
    expect(computeTotalCents([400], 25)).toBe(300);
    const app = createApp();
    const res = await request(app)
      .post("/orders")
      .set("x-user-id", "u-customer")
      .send({
        items: [{ productId: "p-cherry", quantity: 2 }],
        discountCode: "SAVE25",
      });
    expect(res.status).toBe(201);
    expect(res.body.totalCents).toBe(375);
  });

  it("returns 400 for empty items", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/orders")
      .set("x-user-id", "u-customer")
      .send({ items: [] });
    expect(res.status).toBe(400);
  });

  it("admin can list all orders", async () => {
    const app = createApp();
    await request(app)
      .post("/orders")
      .set("x-user-id", "u-customer")
      .send({ items: [{ productId: "p-apple", quantity: 1 }] });
    const res = await request(app)
      .get("/orders/admin/all")
      .set("x-user-id", "u-admin");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
  });

  it("customer cannot access admin listing", async () => {
    const app = createApp();
    const res = await request(app)
      .get("/orders/admin/all")
      .set("x-user-id", "u-customer");
    expect(res.status).toBe(403);
  });

  it("inventory stays consistent under sequential orders that would oversell", async () => {
    const app = createApp();
    store.products.find((p) => p.id === "p-apple")!.inventory = 3;
    const ok = await request(app)
      .post("/orders")
      .set("x-user-id", "u-customer")
      .send({ items: [{ productId: "p-apple", quantity: 3 }] });
    expect(ok.status).toBe(201);
    const fail = await request(app)
      .post("/orders")
      .set("x-user-id", "u-customer")
      .send({ items: [{ productId: "p-apple", quantity: 1 }] });
    expect(fail.status).toBe(409);
    expect(store.products.find((p) => p.id === "p-apple")?.inventory).toBe(0);
  });
});
