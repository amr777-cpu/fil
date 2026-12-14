const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "50mb" }));
app.use(express.static(path.join(__dirname, "public")));

// غيّر هذه القيم لكلمات خاصة بك
const REAL_PASSWORD = "ChangeMe123!";
const ENCRYPTION_KEY = crypto.createHash("sha256").update("SecretKey_2026_Vault").digest();
const RECOVERY_EMAIL = "kassmeamr@gmail.com";

const REAL_DIR = path.join(__dirname, "storage_real");
const DECOY_DIR = path.join(__dirname, "storage_decoy");

fs.mkdirSync(REAL_DIR, { recursive: true });
fs.mkdirSync(DECOY_DIR, { recursive: true });

let failedAttempts = 0;

function getSafeTarget(mode, subPath = "") {
  const base = mode === "real" ? REAL_DIR : DECOY_DIR;
  const cleaned = path.normalize(subPath).replace(/^(\.\.[/\\])+/, "").replace(/^[/\\]+/, "");
  const fullPath = path.resolve(base, cleaned);
  if (!fullPath.startsWith(path.resolve(base))) {
    throw new Error("مسار غير مسموح");
  }
  return fullPath;
}

function encryptBuffer(buffer) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-cbc", ENCRYPTION_KEY, iv);
  return Buffer.concat([iv, cipher.update(buffer), cipher.final()]);
}

function decryptBuffer(encryptedBuffer) {
  const iv = encryptedBuffer.subarray(0, 16);
  const content = encryptedBuffer.subarray(16);
  const decipher = crypto.createDecipheriv("aes-256-cbc", ENCRYPTION_KEY, iv);
  return Buffer.concat([decipher.update(content), decipher.final()]);
}

app.post("/api/login", (req, res) => {
  const { password } = req.body;
  if (password === REAL_PASSWORD) {
    failedAttempts = 0;
    return res.json({ ok: true, mode: "real" });
  }
  failedAttempts++;
  if (failedAttempts > 5) {
    return res.json({ ok: true, mode: "decoy" });
  }
  res.status(401).json({ ok: false, message: `كلمة المرور غير صحيحة (${failedAttempts}/5)` });
});

app.post("/api/list", (req, res) => {
  try {
    const { mode, subPath = "" } = req.body;
    const targetDir = getSafeTarget(mode, subPath);
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });

    const entries = fs.readdirSync(targetDir, { withFileTypes: true });
    const folders = [];
    const files = [];

    for (const entry of entries) {
      if (entry.isDirectory()) {
        folders.push({ name: entry.name });
      } else if (entry.name.endsWith(".enc")) {
        files.push({ name: entry.name.replace(/\.enc$/, "") });
      }
    }
    res.json({ ok: true, folders, files });
  } catch (e) {
    res.status(400).json({ ok: false, message: e.message });
  }
});

app.post("/api/image", (req, res) => {
  try {
    const { mode, subPath = "", fileName } = req.body;
    const filePath = path.join(getSafeTarget(mode, subPath), path.basename(fileName) + ".enc");
    const encrypted = fs.readFileSync(filePath);
    const decrypted = decryptBuffer(encrypted);
    res.json({ ok: true, dataUrl: "data:image/png;base64," + decrypted.toString("base64") });
  } catch (e) {
    res.status(400).json({ ok: false, message: "تعذر قراءة الصورة" });
  }
});

app.post("/api/folder", (req, res) => {
  try {
    const { mode, subPath = "", folderName } = req.body;
    const safeName = path.basename(folderName || "").trim();
    if (!safeName) return res.status(400).json({ ok: false, message: "اسم غير صالح" });
    fs.mkdirSync(path.join(getSafeTarget(mode, subPath), safeName), { recursive: true });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, message: e.message });
  }
});

app.post("/api/upload", (req, res) => {
  try {
    const { mode, subPath = "", fileName, base64Data } = req.body;
    const match = /^data:image\/[a-zA-Z0-9+]+;base64,(.+)$/.exec(base64Data || "");
    if (!match) return res.status(400).json({ ok: false, message: "صورة غير صالحة" });

    const rawBuffer = Buffer.from(match[1], "base64");
    const encrypted = encryptBuffer(rawBuffer);
    const savePath = path.join(getSafeTarget(mode, subPath), path.basename(fileName) + ".enc");
    fs.writeFileSync(savePath, encrypted);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, message: e.message });
  }
});

app.post("/api/move-rename", (req, res) => {
  try {
    const { mode, oldSubPath = "", oldName, newSubPath = "", newName, isFolder } = req.body;
    const suffix = isFolder ? "" : ".enc";
    const src = path.join(getSafeTarget(mode, oldSubPath), path.basename(oldName) + suffix);
    const dest = path.join(getSafeTarget(mode, newSubPath), path.basename(newName) + suffix);
    fs.renameSync(src, dest);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, message: "فشلت العملية" });
  }
});

app.post("/api/delete", (req, res) => {
  try {
    const { mode, subPath = "", name, isFolder } = req.body;
    const suffix = isFolder ? "" : ".enc";
    const target = path.join(getSafeTarget(mode, subPath), path.basename(name) + suffix);
    fs.rmSync(target, { recursive: true, force: true });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, message: "فشل الحذف" });
  }
});

app.post("/api/forgot", (req, res) => {
  console.log(`طلب استعادة كلمة المرور للحساب: ${RECOVERY_EMAIL}`);
  res.json({ ok: true, message: `تم تسجيل طلب الاستعادة لحساب ${RECOVERY_EMAIL}` });
});

app.listen(PORT, () => {
  console.log(`السيرفر يعمل على المنفذ ${PORT}`);
});
