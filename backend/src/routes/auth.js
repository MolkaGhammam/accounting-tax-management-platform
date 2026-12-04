import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Subscriber, User } from "../models/index.js";
import { authenticate, getAccessState } from "../middleware/auth.js";
import { failure, signAccessToken, success } from "../utils.js";

const router = Router();

const authSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  fullName: z.string().optional().nullable(),
  phone: z.string().trim().min(6).max(32).optional(),
  job: z.string().trim().min(2).max(120).optional(),
});

const professionSchema = z.object({
  profession: z
    .enum(["comptable", "avocat", "business_owner", "hr_admin", "other"])
    .default("other"),
});

router.post("/register", (_req, res) => {
  return res
    .status(403)
    .json(
      failure(
        "REGISTRATION_DISABLED",
        "Registration is closed during the private alpha. Please use an account provided by the platform administrator.",
      ),
    );
});

router.post("/login", async (req, res) => {
  const parsed = authSchema.pick({ email: true, password: true }).safeParse(req.body);
  if (!parsed.success)
    return res
      .status(400)
      .json(failure("VALIDATION_ERROR", "Données invalides.", parsed.error.flatten()));

  const user = await User.findOne({ email: parsed.data.email.toLowerCase() });
  const ok = user ? await bcrypt.compare(parsed.data.password, user.password_hash) : false;
  if (!ok)
    return res
      .status(401)
      .json(failure("INVALID_CREDENTIALS", "E-mail ou mot de passe incorrect."));

  res.json(
    success({ token: signAccessToken(user), user: { id: user._id.toString(), email: user.email } }),
  );
});

router.post("/logout", (_req, res) => {
  res.json(success({ ok: true }));
});

router.get("/me", authenticate, async (req, res) => {
  res.json(success(await getAccessState(req.user)));
});

router.patch("/me", authenticate, async (req, res) => {
  const parsed = professionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json(failure("VALIDATION_ERROR", "DonnÃ©es invalides.", parsed.error.flatten()));
  }

  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: { profession: parsed.data.profession } },
    { new: true },
  ).lean();

  res.json(success(await getAccessState(user)));
});

export default router;

