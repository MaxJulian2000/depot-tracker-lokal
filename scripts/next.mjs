/**
 * Startet Next.js ohne dessen anonyme Nutzungsmeldungen an den Hersteller. Die Umgebung muss vor dem Start stehen,
 * in next.config.ts käme sie zu spät; ein eigenes Skript läuft auch unter Windows.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const lauf = spawn(process.execPath, [next, ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => lauf.kill(signal));
lauf.on("exit", (code) => process.exit(code ?? 1));
