import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BRAND_LOGO_PATH = join(__dirname, "../assets/brand-logo.png");
const BRAND_LOGO_CID = "brand-logo@9anouni";
const EMAIL_TEMPLATES_DIR = join(__dirname, "../templates/emails");

/** Brand colors aligned with front-end styles.css */
const BRAND = {
  petrol: "#12414f",
  teal: "#1f8a7d",
  ink: "#0f1b2d",
  inkSoft: "#2c3e52",
  paper: "#f3f6f7",
  surface: "#ffffff",
  line: "#dce3e7",
  name: "منصة القانون الذكي",
};

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderEmailTemplate(fileName, vars) {
  const templatePath = join(EMAIL_TEMPLATES_DIR, fileName);
  let html = readFileSync(templatePath, "utf8");
  for (const [key, value] of Object.entries(vars)) {
    const token = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, "g");
    html = html.replace(token, String(value ?? ""));
  }
  return html;
}

function firstClientUrl() {
  const raw =
    process.env.CLIENT_APP_URL ||
    process.env.CLIENT_URL ||
    "http://127.0.0.1:5173";
  return String(raw).split(",")[0].trim().replace(/\/$/, "");
}

export function companyLoginUrl() {
  return `${firstClientUrl()}/auth`;
}

/** Readable random password: 12 chars, letters + digits (no ambiguous chars). */
export function generateCompanyPassword(length = 12) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function smtpUser() {
  return process.env.SMTP_USER || process.env.EMAIL_USER || "";
}

function smtpPass() {
  const raw = process.env.SMTP_PASS || process.env.EMAIL_PASSWORD || "";
  // Gmail app passwords are often copied with spaces
  return String(raw).replace(/\s+/g, "");
}

function smtpHost() {
  return process.env.SMTP_HOST || "smtp.gmail.com";
}

function mailEnabled() {
  const flag = String(process.env.MAIL_ENABLED ?? "true").toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  return true;
}

function smtpConfigured() {
  return Boolean(smtpHost() && smtpUser() && smtpPass());
}

function createTransport() {
  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    String(process.env.SMTP_SECURE || "").toLowerCase() === "true" || port === 465;
  return nodemailer.createTransport({
    host: smtpHost(),
    port,
    secure,
    auth: {
      user: smtpUser(),
      pass: smtpPass(),
    },
  });
}

function brandLogoAttachment() {
  try {
    return {
      filename: "logo.png",
      content: readFileSync(BRAND_LOGO_PATH),
      cid: BRAND_LOGO_CID,
      contentType: "image/png",
      contentDisposition: "inline",
    };
  } catch {
    return null;
  }
}

export async function sendCompanyAccessCredentialsEmail({
  to,
  companyName,
  email,
  password,
}) {
  const loginUrl = companyLoginUrl();
  const company = companyName || "votre société";
  const from =
    process.env.SMTP_FROM ||
    smtpUser() ||
    "portfolio@example.invalid";
  const subject = `Accès portail entreprise — ${company}`;
  const logoAttachment = brandLogoAttachment();
  const logoSrc = logoAttachment ? `cid:${BRAND_LOGO_CID}` : "";

  const text = [
    `Bonjour,`,
    ``,
    `Votre comptable a créé un accès au portail entreprise pour ${company}.`,
    `Vous pourrez y gérer les informations RH partagées avec votre cabinet (employés, absences, avances, documents).`,
    ``,
    `Identifiants de connexion :`,
    `E-mail : ${email}`,
    `Mot de passe temporaire : ${password}`,
    `Lien : ${loginUrl}`,
    ``,
    `À la première connexion, vous serez invité à choisir un nouveau mot de passe.`,
    `Conservez cet e-mail en lieu sûr. En cas de difficulté, contactez votre comptable.`,
    ``,
    `— ${BRAND.name}`,
  ].join("\n");

  const html = renderEmailTemplate("company-access-credentials.html", {
    brandName: escapeHtml(BRAND.name),
    companyName: escapeHtml(company),
    email: escapeHtml(email),
    password: escapeHtml(password),
    loginUrl: escapeHtml(loginUrl),
    logoSrc,
  });

  if (!mailEnabled()) {
    console.warn(
      `[mail] MAIL_ENABLED=false — identifiants portail pour ${email} / mdp=${password} / url=${loginUrl}`,
    );
    return { queued: false, logged: true };
  }

  if (!smtpConfigured()) {
    const err = new Error(
      "SMTP non configuré (SMTP_HOST, SMTP_USER, SMTP_PASS). Ou définissez MAIL_ENABLED=false en développement.",
    );
    err.code = "SMTP_NOT_CONFIGURED";
    throw err;
  }

  const transport = createTransport();
  await transport.sendMail({
    from,
    to,
    subject,
    text,
    html,
    attachments: logoAttachment ? [logoAttachment] : [],
  });
  return { queued: true, logged: false };
}

export async function sendPortalContactAccountantEmail({
  to,
  accountantName,
  companyName,
  senderEmail,
  message,
}) {
  const from =
    process.env.SMTP_FROM ||
    smtpUser() ||
    "portfolio@example.invalid";
  const company = companyName || "Entreprise";
  const sender = senderEmail || "—";
  const safeMessage = String(message || "").trim();
  const subject = `Message portail — ${company}`;
  const logoAttachment = brandLogoAttachment();
  const logoSrc = logoAttachment ? `cid:${BRAND_LOGO_CID}` : "";

  const text = [
    `Bonjour ${accountantName || "Comptable"},`,
    ``,
    `Nouveau message depuis le portail entreprise.`,
    ``,
    `Société : ${company}`,
    `E-mail : ${sender}`,
    ``,
    `Message :`,
    safeMessage,
    ``,
    `Répondez directement à cet e-mail pour contacter l'entreprise.`,
    ``,
    `— ${BRAND.name}`,
  ].join("\n");

  const html = renderEmailTemplate("portal-contact-accountant.html", {
    brandName: escapeHtml(BRAND.name),
    accountantName: escapeHtml(accountantName || "Comptable"),
    companyName: escapeHtml(company),
    senderEmail: escapeHtml(sender),
    message: escapeHtml(safeMessage),
    logoSrc,
  });

  if (!mailEnabled()) {
    console.warn(`[mail] MAIL_ENABLED=false — message portail pour ${to}:\n${text}`);
    return { queued: false, logged: true };
  }

  if (!smtpConfigured()) {
    const err = new Error(
      "SMTP non configuré (SMTP_HOST, SMTP_USER, SMTP_PASS). Ou définissez MAIL_ENABLED=false en développement.",
    );
    err.code = "SMTP_NOT_CONFIGURED";
    throw err;
  }

  const transport = createTransport();
  await transport.sendMail({
    from,
    to,
    replyTo: senderEmail || undefined,
    subject,
    text,
    html,
    attachments: logoAttachment ? [logoAttachment] : [],
  });
  return { queued: true, logged: false };
}
