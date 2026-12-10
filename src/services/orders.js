import { ApiError } from "../errors.js";
import { Prisma } from "../generated/prisma/client.ts";
import { OrderStatus, Role } from "../generated/prisma/enums.ts";
import { addressFields } from "./addresses.js";
import { courierFields } from "./couriers.js";

const orderFields = {
  id: true,
  userId: true,
  pickupAddressId: true,
  deliveryAddressId: true,
  courierId: true,
  description: true,
  status: true,
  createdAt: true,
  updatedAt: true,
};

const orderDetails = {
  ...orderFields,
  pickupAddress: { select: addressFields },
  deliveryAddress: { select: addressFields },
  courier: { select: courierFields },
};

const previousStatus = {
  [OrderStatus.IN_TRANSIT]: OrderStatus.ASSIGNED,
  [OrderStatus.DELIVERED]: OrderStatus.IN_TRANSIT,
};

function visibleOrders(user) {
  return user.role === Role.admin ? {} : { userId: user.id };
}

function orderNotFound() {
  return new ApiError(404, "ORDER_NOT_FOUND", "Заказ не найден.");
}

async function requireOwnedAddresses(prisma, userId, { pickupAddressId, deliveryAddressId }) {
  const ids = [...new Set([pickupAddressId, deliveryAddressId].filter(Boolean))];
  if (ids.length === 0) return;

  const found = await prisma.address.count({ where: { userId, id: { in: ids } } });

  if (found !== ids.length) {
    throw new ApiError(404, "ADDRESS_NOT_FOUND", "Адрес не найден в вашей адресной книге.");
  }
}

async function requireOrderStatus(prisma, where, expectedStatus, conflictMessage) {
  const order = await prisma.order.findUnique({ where, select: { status: true } });
  if (!order) throw orderNotFound();

  if (order.status !== expectedStatus) {
    throw new ApiError(409, "STATUS_CONFLICT", conflictMessage);
  }
}

async function changeOrder(prisma, where, conflictMessage, change) {
  try {
    return await change();
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2025") {
      throw error;
    }

    const order = await prisma.order.findUnique({ where, select: { id: true } });
    if (!order) throw orderNotFound();
    throw new ApiError(409, "STATUS_CONFLICT", conflictMessage);
  }
}

export async function createOrder(prisma, userId, order) {
  await requireOwnedAddresses(prisma, userId, order);
  return prisma.order.create({
    data: { ...order, userId, status: OrderStatus.NEW },
    select: orderDetails,
  });
}

export function listOrders(prisma, user) {
  return prisma.order.findMany({
    where: visibleOrders(user),
    select: orderFields,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

export async function getOrder(prisma, user, id) {
  const order = await prisma.order.findUnique({
    where: { id, ...visibleOrders(user) },
    select: orderDetails,
  });

  if (!order) throw orderNotFound();
  return order;
}

export async function editOrder(prisma, userId, id, changes) {
  const where = { id, userId };
  const conflict = "Изменить можно только новый заказ.";
  await requireOrderStatus(prisma, where, OrderStatus.NEW, conflict);
  await requireOwnedAddresses(prisma, userId, changes);

  return changeOrder(prisma, where, conflict, () => prisma.order.update({
    where: { ...where, status: OrderStatus.NEW },
    data: changes,
    select: orderDetails,
  }));
}

export function deleteOrder(prisma, userId, id) {
  const where = { id, userId };
  return changeOrder(prisma, where, "Удалить можно только новый заказ.", () => prisma.order.delete({
    where: { ...where, status: OrderStatus.NEW },
    select: { id: true },
  }));
}

export async function assignCourier(prisma, id, courierId) {
  const where = { id };
  const conflict = "Назначить курьера можно только на новый заказ.";
  await requireOrderStatus(prisma, where, OrderStatus.NEW, conflict);

  const courier = await prisma.courier.findUnique({ where: { id: courierId }, select: { id: true } });
  if (!courier) throw new ApiError(404, "COURIER_NOT_FOUND", "Курьер не найден.");

  return changeOrder(prisma, where, conflict, () => prisma.order.update({
    where: { ...where, status: OrderStatus.NEW },
    data: { courierId, status: OrderStatus.ASSIGNED },
    select: orderDetails,
  }));
}

export async function setOrderStatus(prisma, id, status) {
  const where = { id };
  const conflict = "Заказ можно перевести только на следующий этап доставки.";
  const expectedStatus = previousStatus[status];

  if (!expectedStatus) {
    // A known, forbidden target still returns 404 for a missing order.
    const order = await prisma.order.findUnique({ where, select: { id: true } });
    if (!order) throw orderNotFound();
    throw new ApiError(409, "STATUS_CONFLICT", conflict);
  }

  return changeOrder(prisma, where, conflict, () => prisma.order.update({
    where: { ...where, status: expectedStatus },
    data: { status },
    select: orderDetails,
  }));
}
