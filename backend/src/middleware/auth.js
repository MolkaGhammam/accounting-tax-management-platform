import jwt from "jsonwebtoken";
import { failure } from "../utils.js";
import { Subscriber, User } from "../models/index.js";

export async function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json(failure("UNAUTHENTICATED", "يرجى تسجيل الدخول."));

  try {
    const payload = jwt.verify(
      token,
      process.env.JWT_ACCESS_SECRET || "dev-change-this-access-secret",
    );
    const user = await User.findById(payload.sub).lean();
    if (!user) return res.status(401).json(failure("UNAUTHENTICATED", "الجلسة غير صالحة."));
    req.user = user;
    next();
  } catch {
    return res.status(401).json(failure("UNAUTHENTICATED", "انتهت صلاحية الجلسة."));
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user?.roles?.includes("admin")) {
    return res.status(403).json(failure("FORBIDDEN", "هذه الصفحة مخصصة للمشرفين فقط."));
  }
  next();
}

export async function getAccessState(user) {
  if (!user) return null;
  const sub = await Subscriber.findOne({ user_id: user._id }).lean();
  const trialEndsAt = sub?.trial_ends_at ? new Date(sub.trial_ends_at) : null;
  const trialActive = trialEndsAt ? trialEndsAt.getTime() > Date.now() : false;
  const isAdmin = user.roles?.includes("admin") ?? false;
  const trialDaysLeft = trialEndsAt
    ? Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86400000))
    : 0;

  return {
    userId: user._id.toString(),
    email: user.email,
    profession: user.profession || "other",
    isAdmin,
    subscribed: !!sub?.subscribed,
    trialEndsAt,
    hasAccess: isAdmin || !!sub?.subscribed || trialActive,
    trialDaysLeft,
  };
}

export async function requireContentAccess(req, res, next) {
  const access = await getAccessState(req.user);
  if (!access?.hasAccess) {
    return res
      .status(403)
      .json(failure("SUBSCRIPTION_REQUIRED", "انتهت فترة النفاذ. يرجى تفعيل الاشتراك."));
  }
  req.access = access;
  next();
}
