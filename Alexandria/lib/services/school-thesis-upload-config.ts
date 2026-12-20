import "server-only";

import postgres from "postgres";
import { cache } from "react";
import {
  getSchoolPostgresApplicationName,
} from "./school-postgres-config";
import {
  getSchoolPostgresTarget,
  isSchoolThesisBrowseEnabled,
} from "./school-thesis-browse";

let writePool: ReturnType<typeof postgres> | undefined;

export const isSchoolThesisUploadEnabled = cache(async () => {
  if (!(await isSchoolThesisBrowseEnabled())) return false;
  return process.env.DCISM_POSTGRES_UPLOAD_ENABLED === "true";
});

export function getSchoolWritePool() {
  if (writePool) return writePool;

  const database = process.env.DCISM_POSTGRES_WRITE_DATABASE;
  const user = process.env.DCISM_POSTGRES_WRITE_USER;
  const password = process.env.DCISM_POSTGRES_WRITE_PASSWORD;
  if (!database || !user || !password) {
    throw new Error("The DCISM scoped write login is not configured.");
  }

  const { host, port } = getSchoolPostgresTarget();
  const applicationName = getSchoolPostgresApplicationName("upload");
  writePool = postgres({
    host,
    port,
    database,
    user,
    password,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 5,
    fetch_types: false,
    connection: {
      application_name: applicationName,
      options: "-c statement_timeout=10000",
    },
  });
  return writePool;
}
