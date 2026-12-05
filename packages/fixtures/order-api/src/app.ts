import express from "express";
import { ordersRouter } from "./routes/orders.js";
import { productsRouter } from "./routes/products.js";

export function createApp() {
  const app = express();
  app.use(express.json());
  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.use("/products", productsRouter);
  app.use("/orders", ordersRouter);
  return app;
}
