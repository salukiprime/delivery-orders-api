export const addressFields = {
  id: true,
  city: true,
  street: true,
  building: true,
  apartment: true,
};

export function createAddress(prisma, userId, address) {
  return prisma.address.create({ data: { ...address, userId }, select: addressFields });
}

export function listAddresses(prisma, userId) {
  return prisma.address.findMany({
    where: { userId },
    select: addressFields,
    orderBy: [{ city: "asc" }, { street: "asc" }, { building: "asc" }, { id: "asc" }],
  });
}
