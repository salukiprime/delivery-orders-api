import { createAddress, listAddresses } from "../services/addresses.js";

export function addressController(prisma) {
  return {
    async create(req, res) {
      const address = await createAddress(prisma, req.user.id, res.locals.body);
      res.status(201).json({ address });
    },
    async list(req, res) {
      const addresses = await listAddresses(prisma, req.user.id);
      res.json({ addresses });
    },
  };
}
