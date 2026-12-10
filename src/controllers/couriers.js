import { listCouriers } from "../services/couriers.js";

export function courierController(prisma) {
  return {
    async list(req, res) {
      const couriers = await listCouriers(prisma);
      res.json({ couriers });
    },
  };
}
