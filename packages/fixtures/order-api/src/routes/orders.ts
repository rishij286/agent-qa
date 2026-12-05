import { Router } from "express";
import {
  createOrder,
  getOrder,
  listOrders,
  OrderError,
} from "../services/orders.js";
import {
  requireAuth,
  requireRole,
  type AuthedRequest,
} from "../middleware/auth.js";

export const ordersRouter = Router();

ordersRouter.get(
  "/admin/all",
  requireAuth,
  requireRole("admin"),
  (_req, res) => {
    const result = listOrders({ page: 1, pageSize: 100 });
    res.json(result);
  },
);

ordersRouter.post("/", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.user!;
    const body = req.body as {
      items?: Array<{ productId: string; quantity: number }>;
      discountCode?: string;
      userId?: string;
    };

    // Customers may only create orders for themselves.
    const userId = body.userId ?? user.id;
    if (user.role !== "admin" && userId !== user.id) {
      res.status(403).json({ error: "cannot create order for another user" });
      return;
    }

    const order = await createOrder({
      userId,
      items: body.items ?? [],
      discountCode: body.discountCode,
    });
    res.status(201).json(order);
  } catch (err) {
    if (err instanceof OrderError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: "internal error" });
  }
});

ordersRouter.get("/:id", requireAuth, async (req: AuthedRequest, res) => {
  const order = await getOrder(String(req.params.id));
  if (!order) {
    res.status(404).json({ error: "not found" });
    return;
  }
  if (req.user!.role !== "admin" && order.userId !== req.user!.id) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  res.json(order);
});

ordersRouter.get("/", requireAuth, (req: AuthedRequest, res) => {
  try {
    const page = Number(req.query.page ?? 1);
    const pageSize = Number(req.query.pageSize ?? 10);
    const userId =
      req.user!.role === "admin" && typeof req.query.userId === "string"
        ? req.query.userId
        : req.user!.id;
    const result = listOrders({ userId, page, pageSize });
    res.json(result);
  } catch (err) {
    if (err instanceof OrderError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: "internal error" });
  }
});
