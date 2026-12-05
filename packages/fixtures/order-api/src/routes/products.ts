import { Router } from "express";
import { store } from "../store.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const productsRouter = Router();

productsRouter.get("/", (_req, res) => {
  res.json({ items: store.products });
});

productsRouter.get("/:id", (req, res) => {
  const product = store.products.find((p) => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ error: "not found" });
    return;
  }
  res.json(product);
});

productsRouter.patch(
  "/:id/inventory",
  requireAuth,
  requireRole("admin"),
  (req, res) => {
    const product = store.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const inventory = Number((req.body as { inventory?: number }).inventory);
    if (!Number.isInteger(inventory) || inventory < 0) {
      res.status(400).json({ error: "inventory must be a non-negative integer" });
      return;
    }
    product.inventory = inventory;
    res.json(product);
  },
);
