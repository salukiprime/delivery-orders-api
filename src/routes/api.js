import { Router } from "express";
import { addressController } from "../controllers/addresses.js";
import { authController } from "../controllers/auth.js";
import { courierController } from "../controllers/couriers.js";
import { orderController } from "../controllers/orders.js";
import { Role } from "../generated/prisma/enums.ts";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  addressSchema,
  assignmentSchema,
  createOrderSchema,
  loginSchema,
  orderIdSchema,
  patchOrderSchema,
  registerSchema,
  statusSchema,
} from "../validation/schemas.js";

export function createApiRouter(prisma, secret) {
  const router = Router();
  const auth = authController(prisma, secret);
  const addresses = addressController(prisma);
  const orders = orderController(prisma);
  const couriers = courierController(prisma);
  const authenticated = requireAuth(secret);
  const client = requireRole(Role.user);
  const dispatcher = requireRole(Role.admin);
  const orderId = validate(orderIdSchema, "params");

  router.post("/auth/register", validate(registerSchema), auth.register);
  router.post("/auth/login", validate(loginSchema), auth.login);

  router.post("/addresses", authenticated, client, validate(addressSchema), addresses.create);
  router.get("/addresses", authenticated, client, addresses.list);

  router.post("/orders", authenticated, client, validate(createOrderSchema), orders.create);
  router.get("/orders", authenticated, orders.list);
  router.get("/orders/:id", authenticated, orderId, orders.get);
  router.patch("/orders/:id", authenticated, client, orderId, validate(patchOrderSchema), orders.edit);
  router.delete("/orders/:id", authenticated, client, orderId, orders.remove);

  router.get("/couriers", authenticated, dispatcher, couriers.list);
  router.patch("/orders/:id/assignment", authenticated, dispatcher, orderId, validate(assignmentSchema), orders.assign);
  router.patch("/orders/:id/status", authenticated, dispatcher, orderId, validate(statusSchema), orders.setStatus);

  return router;
}
