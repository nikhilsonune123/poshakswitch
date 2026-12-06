import "dotenv/config";
import { prisma } from "../src/config/database.js";

const main = async (): Promise<void> => {
  const email = process.argv[2]?.trim().toLowerCase();

  if (!email) {
    throw new Error("Please provide a registered email address");
  }

  const user = await prisma.user.update({
    where: {
      email,
      status: "ACTIVE",
      deletedAt: null,
    },
    data: {
      role: "ADMIN",
    },
    select: {
      userId: true,
      email: true,
      role: true,
    },
  });

  console.log("User promoted successfully:", user);
};

main()
  .catch((error) => {
    console.error("Admin promotion failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });