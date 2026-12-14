import "dotenv/config";
import { once } from "node:events";

import app from "./app.js";

import {
  connectDatabase,
  disconnectDatabase,
} from "./config/database.js";

const port = Number(process.env.PORT ?? 5000);

const startServer = async (): Promise<void> => {
  try {
    await connectDatabase();

    const server = app.listen(port);
    // once() rejects on the server's error event, including asynchronous bind failures.
    await once(server, "listening");
    const address = server.address();
    const boundPort = address && typeof address !== "string" ? address.port : port;
    console.log(`PoshakSwitch API running on port ${boundPort}`);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    const reason = code === "EADDRINUSE" || code === "EACCES" || code === "EADDRNOTAVAIL"
      ? code : "STARTUP_ERROR";
    console.error("Failed to start PoshakSwitch API", reason);
    process.exitCode = 1;
    await disconnectDatabase().catch(() => console.error("Failed to disconnect PostgreSQL"));
  }
};

void startServer();
