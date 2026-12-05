import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
import { store } from "./store.js";

describe("orders verify suite", () => {
  beforeEach(() => {
    store.reset();
  });

  it("creates an order and decrements inventory", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/orders")
      .set("x-user-id", "u-customer")
      .send({
        items: [{ productId: "p-apple", quantity: 2 }],
        discountCode: "SAVE10",
      });
    expect(res.status).toBe(201);
    expect(res.body.totalCents).toBe(180);
    expect(typeof res.body.id).toBe("string");
    expect(store.products.find((p) => p.id === "p-apple")?.inventory).toBe(48);
  });

  it("rejects missing auth", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/orders")
      .send({ items: [{ productId: "p-apple", quantity: 1 }] });
    expect(res.status).toBe(401);
  });

  it("rejects empty items with 400", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/orders")
      .set("x-user-id", "u-customer")
      .send({ items: [] });
    expect(res.status).toBe(400);
  });

  it("paginates orders with 1-based pages", async () => {
    const app = createApp();
    for (let i = 0; i < 3; i++) {
      await request(app)
        .post("/orders")
        .set("x-user-id", "u-customer")
        .send({ items: [{ productId: "p-banana", quantity: 1 }] });
    }
    const page1 = await request(app)
      .get("/orders")
      .query({ page: 1, pageSize: 2 })
      .set("x-user-id", "u-customer");
    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.total).toBe(3);

    const page2 = await request(app)
      .get("/orders")
      .query({ page: 2, pageSize: 2 })
      .set("x-user-id", "u-customer");
    expect(page2.body.items).toHaveLength(1);
  });

  it("forbids customers from creating orders for other users", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/orders")
      .set("x-user-id", "u-customer")
      .send({
        userId: "u-admin",
        items: [{ productId: "p-apple", quantity: 1 }],
      });
    expect(res.status).toBe(403);
  });

  it("returns 409 when inventory is insufficient", async () => {
    const app = createApp();
    store.products.find((p) => p.id === "p-apple")!.inventory = 1;
    const res = await request(app)
      .post("/orders")
      .set("x-user-id", "u-customer")
      .send({ items: [{ productId: "p-apple", quantity: 5 }] });
    expect(res.status).toBe(409);
  });

  it("lists products without auth", async () => {
    const app = createApp();
    const res = await request(app).get("/products");
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
  });
});
