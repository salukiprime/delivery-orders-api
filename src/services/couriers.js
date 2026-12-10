export const courierFields = { id: true, name: true, phone: true };

export function listCouriers(prisma) {
  return prisma.courier.findMany({ select: courierFields, orderBy: [{ name: "asc" }, { id: "asc" }] });
}
