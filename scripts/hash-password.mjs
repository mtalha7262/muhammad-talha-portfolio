#!/usr/bin/env node
/* ==========================================================================
   Credential helper for the admin dashboard.

   Usage:
     node scripts/hash-password.mjs "your-password"   -> ADMIN_PASSWORD_HASH
     node scripts/hash-password.mjs --secret          -> SESSION_SECRET
     node scripts/hash-password.mjs                   -> prompts for a password
   ========================================================================== */

import crypto from "node:crypto";
import readline from "node:readline";
import { promisify } from "node:util";

const scrypt = promisify(crypto.scrypt);
const MIN_PASSWORD_LENGTH = 10;

function printSecret() {
  console.log("\nSESSION_SECRET (add to .env and to Vercel environment variables):\n");
  console.log(`SESSION_SECRET=${crypto.randomBytes(48).toString("base64url")}\n`);
}

async function hashAndPrint(password) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    console.error(`\nPassword must be at least ${MIN_PASSWORD_LENGTH} characters long.\n`);
    process.exitCode = 1;
    return;
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64);
  const hash = `scrypt$${salt}$${derived.toString("hex")}`;

  console.log("\nADMIN_PASSWORD_HASH (add to .env and to Vercel environment variables):\n");
  console.log(`ADMIN_PASSWORD_HASH=${hash}\n`);
  console.log("Keep this value private. It cannot be reversed — only verified.\n");
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const stdin = process.stdin;
    process.stdout.write(question);

    const wasRaw = stdin.isRaw;
    if (stdin.isTTY) stdin.setRawMode?.(true);

    let value = "";
    const onData = (chunk) => {
      const char = chunk.toString("utf8");
      if (char === "\n" || char === "\r" || char === "\u0004") {
        stdin.setRawMode?.(wasRaw ?? false);
        stdin.removeListener("data", onData);
        process.stdout.write("\n");
        rl.close();
        resolve(value);
        return;
      }
      if (char === "\u0003") {
        process.stdout.write("\n");
        process.exit(1);
      }
      if (char === "\u007f" || char === "\b") {
        value = value.slice(0, -1);
        return;
      }
      value += char;
    };
    stdin.on("data", onData);
  });
}

const args = process.argv.slice(2);

if (args.includes("--secret")) {
  printSecret();
} else if (args.includes("--help") || args.includes("-h")) {
  console.log(`
Usage:
  node scripts/hash-password.mjs "your-password"   Generate ADMIN_PASSWORD_HASH
  node scripts/hash-password.mjs --secret          Generate SESSION_SECRET
  node scripts/hash-password.mjs                   Prompt for a password
`);
} else if (args.length && !args[0].startsWith("--")) {
  await hashAndPrint(args[0]);
} else if (process.stdin.isTTY) {
  const password = await askHidden("Choose an admin password (min 10 chars, hidden): ");
  await hashAndPrint(password);
} else {
  let input = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => (input += chunk));
  process.stdin.on("end", async () => {
    await hashAndPrint(input.replace(/\r?\n$/, ""));
  });
}
