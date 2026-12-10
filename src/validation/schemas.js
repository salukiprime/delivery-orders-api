import { z } from "zod";
import { OrderStatus } from "../generated/prisma/enums.ts";

const text = (max) => z.string().trim().min(1).max(max);
const uuid = z.uuid().toLowerCase();
const orderFields = {
  pickupAddressId: uuid,
  deliveryAddressId: uuid,
  description: text(1000),
};

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const newPasswordSchema = z.string().min(8).max(128);

export const registerSchema = z.strictObject({
  name: text(100),
  email: emailSchema,
  password: newPasswordSchema,
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const addressSchema = z.strictObject({
  city: text(100),
  street: text(150),
  building: text(30),
  apartment: text(30).nullish(),
});

export const orderIdSchema = z.strictObject({ id: uuid });
export const createOrderSchema = z.strictObject(orderFields);
export const patchOrderSchema = createOrderSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { error: "Передайте хотя бы одно поле для изменения." },
);
export const assignmentSchema = z.strictObject({ courierId: uuid });
export const statusSchema = z.strictObject({ status: z.enum(OrderStatus) });
