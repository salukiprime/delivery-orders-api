import { assignCourier, createOrder, deleteOrder, editOrder, getOrder, listOrders, setOrderStatus } from "../services/orders.js";

export function orderController(prisma) {
  return {
    async create(req, res) {
      const order = await createOrder(prisma, req.user.id, res.locals.body);
      res.location(`/api/orders/${order.id}`).status(201).json({ order });
    },
    async list(req, res) {
      const orders = await listOrders(prisma, req.user);
      res.json({ orders });
    },
    async get(req, res) {
      const order = await getOrder(prisma, req.user, res.locals.params.id);
      res.json({ order });
    },
    async edit(req, res) {
      const order = await editOrder(prisma, req.user.id, res.locals.params.id, res.locals.body);
      res.json({ order });
    },
    async remove(req, res) {
      const { id } = await deleteOrder(prisma, req.user.id, res.locals.params.id);
      res.json({ id, deleted: true });
    },
    async assign(req, res) {
      const order = await assignCourier(prisma, res.locals.params.id, res.locals.body.courierId);
      res.json({ order });
    },
    async setStatus(req, res) {
      const order = await setOrderStatus(prisma, res.locals.params.id, res.locals.body.status);
      res.json({ order });
    },
  };
}
