import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../common/error/AppError.js';

export async function createRequest({ requestedById, reason, changes, previous }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${requestedById} FOR UPDATE`;
    const pending = await tx.accountChangeRequest.findFirst({ where: { requestedById, status: 'PENDING' } });
    if (pending) {
      throw new AppError(409, 'PENDING_REQUEST_EXISTS', 'Bạn đang có yêu cầu chưa được xử lý. Vui lòng chờ quản trị viên xét duyệt.');
    }
    return tx.accountChangeRequest.create({
      data: { requestedById, reason, changes, previous, status: 'PENDING' },
    });
  });
}

export async function findRequestsByUserId(userId) {
  return prisma.accountChangeRequest.findMany({
    where: { requestedById: userId },
    include: {
      reviewedBy: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function updateUserDirect(id, data) {
  return prisma.user.update({
    where: { id },
    data,
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true,
      updatedAt: true,
    },
  });
}
