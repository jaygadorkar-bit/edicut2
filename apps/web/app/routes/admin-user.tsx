import { safeAdminRedirect } from "../lib/safe-redirect";
import { invalidateAccountSessionsByEmail } from "../lib/account-sessions.server";
import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "react-router";
import { redirect, useActionData, useLoaderData, useNavigation } from "react-router";
import bcrypt from "bcryptjs";
import { and, eq, isNotNull, ne, sql } from "drizzle-orm";
import { adminUsers as adminUsersTable, users as usersTable } from "@edicut/db/schema";
import { getDbFromContext } from "../lib/db.server";
import { isAdminRole, requireAdminUser } from "../lib/session.server";
import { ADMIN_BASE_PATH, ADMIN_LOGIN_PATH, adminPath } from "../lib/admin-paths";
import { toPublicAdminUser } from "../lib/admin-public";
import { isUserRole } from "../lib/admin-user-roles";
import { AdminUserDetails } from "../components/AdminUserDetails";
import stylesheetUrl from "../styles/admin-user.css?url";
import { resetCreatorProfile } from "../lib/client-workspace.server";
import { deleteSupabaseUsersByEmail, updateSupabaseUserEmailByEmail, updateSupabaseUserPasswordByEmail } from "../integrations/supabase/client.server";
import { AdminPanelShell } from "../components/AdminPanelShell";
import { consumeUsageLimit, requestBodyExceedsLimit } from "../lib/usage-protection.server";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { isWorkspaceRecordId } from "../lib/workspace";
import { chatAccessRecipients, notifyChatAccessChange } from "../lib/chat-realtime.server";
import { removeD1ChatUsers } from "../lib/chat-cleanup.server";
import { chatMigrationPaused } from "../lib/chat-store.server";

export function links() { return [{ rel: "stylesheet", href: stylesheetUrl }]; }

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => {
  return [
    { title: loaderData?.user ? `${loaderData.user.email} - Admin - EdiCut` : "Edit account - Admin - EdiCut" },
    { name: "robots", content: "noindex,nofollow" },
  ];
};

export function headers() {
  return {
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "Cache-Control": "no-store",
    "Referrer-Policy": "same-origin",
  };
}

const ALLOWED_PROFILE_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const RASTER_DATA_IMAGE_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/;

function isValidProfileImageUrl(value: string) {
  if (RASTER_DATA_IMAGE_PATTERN.test(value)) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function detectRasterImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return "image/gif";
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  return null;
}

function getUserId(params: LoaderFunctionArgs["params"] | ActionFunctionArgs["params"]) {
  const userId = params.userId;

  if (!userId || !isWorkspaceRecordId(userId)) {
    throw new Response("User not found", { status: 404 });
  }

  return userId;
}

function readOptionalText(formData: FormData, key: string) {
  const value = String(formData.get(key) ?? "").trim();
  return value || null;
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function safeAdminReturnTo(value: string | null) {
  return safeAdminRedirect(value);
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";

  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return btoa(binary);
}

export async function loader({ request, context, params }: LoaderFunctionArgs) {
  const db = getDbFromContext(context);
  const userId = getUserId(params);
  const url = new URL(request.url);
  const adminUser = await requireAdminUser(request, db, context, `${url.pathname}${url.search}`);
  const returnTo = safeAdminReturnTo(url.searchParams.get("returnTo"));
  const user = await db.query.users.findFirst({
    where: eq(usersTable.id, userId),
  });

  if (!user) {
    throw new Response("User not found", { status: 404 });
  }

  return {
    adminUser: toPublicAdminUser(adminUser),
    canEdit: isAdminRole(adminUser.role),
    returnTo,
    user: toPublicAdminUser(user),
  };
}

export async function action({ request, context, params }: ActionFunctionArgs) {
  if (!isSameSiteMutation(request)) return forbiddenMutation();
  if (requestBodyExceedsLimit(request, 2 * 1024 * 1024)) {
    return { error: "This admin account request is too large. Profile images are limited to 1 MB." };
  }

  const db = getDbFromContext(context);
  const adminUser = await requireAdminUser(request, db, context);
  const userId = getUserId(params);
  const url = new URL(request.url);
  const returnTo = safeAdminReturnTo(url.searchParams.get("returnTo"));

  if (!isAdminRole(adminUser.role)) {
    return { error: "Permission denied." };
  }

  const actionLimit = await consumeUsageLimit({
    context,
    request,
    bindingName: "USER_ACTION_LIMITER",
    key: `admin:${adminUser.id}`,
    localLimit: 60,
    localPeriodSeconds: 60,
  });
  if (actionLimit !== "allowed") {
    return {
      error: actionLimit === "limited"
        ? "Several admin actions were submitted. Wait a minute and try again."
        : "Usage protection is temporarily unavailable. Please try again shortly.",
    };
  }

  const formData = await readMutationForm(request, 2 * 1024 * 1024);
  if (!formData) return { error: "Submit a valid account form. Profile images are limited to 1 MB." };
  const intent = String(formData.get("intent") ?? "");

  if (intent === "save-profile") {
    const name = readOptionalText(formData, "name");
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const phone = readOptionalText(formData, "phone");
    const country = readOptionalText(formData, "country");
    const billingEmail = readOptionalText(formData, "billingEmail")?.toLowerCase() ?? null;
    const address = readOptionalText(formData, "address");
    const zipCode = readOptionalText(formData, "zipCode");
    let profileImageUrl = readOptionalText(formData, "profileImageUrl");
    const profileImageFile = formData.get("profileImageFile");
    const role = String(formData.get("role") ?? "");
    const active = formData.get("active") === "on";

    if (!email || email.length > 254 || !isEmail(email)) {
      return { error: "Enter a valid email address." };
    }
    if (name && name.length > 120) return { error: "Names are limited to 120 characters." };
    if (phone && phone.length > 32) return { error: "Phone numbers are limited to 32 characters." };
    if (country && country.length > 120) return { error: "Country names are limited to 120 characters." };
    if (billingEmail && (billingEmail.length > 254 || !isEmail(billingEmail))) return { error: "Enter a valid billing email address." };
    if (address && address.length > 300) return { error: "Addresses are limited to 300 characters." };
    if (zipCode && zipCode.length > 32) return { error: "ZIP / postal codes are limited to 32 characters." };
    const maxProfileImageLength = profileImageUrl?.startsWith("data:image/") ? 1_400_000 : 2_048;
    if (profileImageUrl && profileImageUrl.length > maxProfileImageLength) {
      return { error: "Profile image data is too large. Upload an image no larger than 1 MB." };
    }
    if (profileImageUrl && !isValidProfileImageUrl(profileImageUrl)) {
      return { error: "Profile image URL must use HTTPS or a PNG, JPEG, WebP, or GIF image." };
    }

    if (!isUserRole(role)) {
      return { error: "Choose a valid role." };
    }

    if (profileImageFile instanceof File && profileImageFile.size > 0) {
      if (!ALLOWED_PROFILE_IMAGE_MIMES.has(profileImageFile.type)) {
        return { error: "Upload a PNG, JPEG, WebP, or GIF image for the profile picture." };
      }

      if (profileImageFile.size > 1_000_000) {
        return { error: "Profile picture must be 1 MB or smaller." };
      }

      const buffer = await profileImageFile.arrayBuffer();
      const detectedMime = detectRasterImageMime(new Uint8Array(buffer));
      if (!detectedMime || !ALLOWED_PROFILE_IMAGE_MIMES.has(detectedMime)) {
        return { error: "Upload a valid PNG, JPEG, WebP, or GIF image for the profile picture." };
      }

      profileImageUrl = `data:${detectedMime};base64,${arrayBufferToBase64(buffer)}`;
    }

    try {
      const existingUser = await db.query.users.findFirst({
        columns: { email: true },
        where: eq(usersTable.id, userId),
      });
      if (!existingUser) return { error: "This account could not be found." };
      if (existingUser.email.trim().toLowerCase() !== email) {
        const duplicate = await db.query.users.findFirst({
          columns: { id: true },
          where: and(eq(usersTable.email, email), ne(usersTable.id, userId)),
        });
        if (duplicate) return { error: "Another account already uses that email." };
        await updateSupabaseUserEmailByEmail(context, existingUser.email, email, userId);
      }

      await db
        .update(usersTable)
        .set({
          name,
          email,
          phone,
          country,
          billingEmail,
          address,
          zipCode,
          profileImageUrl,
          role,
          active,
          updatedAt: new Date(),
        })
        .where(eq(usersTable.id, userId));
      await notifyChatAccessChange(db, context, { userIds: [userId] });

      return { success: "Account updated." };
    } catch (error: any) {
      if (error?.message?.includes("unique") || error?.code === "23505") {
        return { error: "Another account already uses that email." };
      }

      console.error("Admin account update error:", error);
      return { error: "Failed to update account." };
    }
  }

  if (intent === "reset-creator-profile") {
    try {
      const reset = await resetCreatorProfile(db, userId);
      return reset
        ? { success: "Creator profile reset. The user can set it up again." }
        : { error: "This user does not have a saved creator profile." };
    } catch (error) {
      console.error("Admin creator profile reset error:", error);
      return { error: "Could not reset the creator profile. Please try again later." };
    }
  }

  if (intent === "reset-password") {
    const password = String(formData.get("password") ?? "");
    const confirmPassword = String(formData.get("confirmPassword") ?? "");

    if (password.length < 12 || new TextEncoder().encode(password).byteLength > 72) {
      return { error: "Password must be at least 12 characters and no more than 72 bytes." };
    }

    if (password !== confirmPassword) {
      return { error: "Passwords do not match." };
    }

    try {
      const targetUser = await db.query.users.findFirst({
        columns: { email: true },
        where: eq(usersTable.id, userId),
      });
      if (!targetUser) return { error: "This account could not be found." };

      const targetEmail = targetUser.email.trim().toLowerCase();
      if (targetEmail === adminUser.email.trim().toLowerCase()) {
        return { error: "Use your admin account settings and current password to change your own password." };
      }

      const matchingAdmin = await db.query.adminUsers.findFirst({
        columns: { id: true },
        where: sql`lower(trim(${adminUsersTable.email})) = ${targetEmail}`,
      });
      if (matchingAdmin) {
        return { error: "This email belongs to an administrator account. Manage its password from admin staff settings." };
      }

      await updateSupabaseUserPasswordByEmail(context, targetUser.email, password, userId);
      await db
        .update(usersTable)
        .set({
          passwordHash: bcrypt.hashSync(password, 12),
          updatedAt: new Date(),
        })
        .where(eq(usersTable.id, userId));
      await invalidateAccountSessionsByEmail(db, targetUser.email);
      return { success: "Password reset." };
    } catch (error) {
      console.error("Admin user password reset error:", error);
      return { error: "Could not reset this account’s password. Check the authentication connection and try again." };
    }
  }

  if (intent === "move-to-trash") {
    await db
      .update(usersTable)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(usersTable.id, userId));
    await notifyChatAccessChange(db, context, { userIds: [userId] });

    return redirect(returnTo);
  }

  if (intent === "restore") {
    await db
      .update(usersTable)
      .set({ deletedAt: null, updatedAt: new Date() })
      .where(eq(usersTable.id, userId));
    await notifyChatAccessChange(db, context, { userIds: [userId] });

    return { success: "Account restored." };
  }

  if (intent === "permanent-delete") {
    if (chatMigrationPaused(context)) return { error: "Chat migration is in progress. Please retry permanent deletion after the upgrade finishes." };
    try {
      const target = await db.query.users.findFirst({
        columns: { email: true, deletedAt: true },
        where: eq(usersTable.id, userId),
      });
      if (!target?.deletedAt) return { error: "Only accounts in trash can be permanently deleted." };
      const matchingAdmin = await db.query.adminUsers.findFirst({
        columns: { id: true },
        where: eq(adminUsersTable.email, target.email.trim().toLowerCase()),
      });
      if (matchingAdmin) return { error: "This email is also used by an admin account. Change the admin email before permanently deleting this customer profile." };

      const chatRecipientKeys = await chatAccessRecipients(db, [userId], undefined, context).catch(() => [`user:${userId}`]);
      await deleteSupabaseUsersByEmail(context, [target.email]);
      await removeD1ChatUsers(context, [userId]);
      const [deletedUser] = await db.delete(usersTable)
        .where(and(eq(usersTable.id, userId), isNotNull(usersTable.deletedAt)))
        .returning();
      if (!deletedUser) return { error: "Only accounts in trash can be permanently deleted." };
      await notifyChatAccessChange(db, context, { recipientKeys: chatRecipientKeys });
      return redirect(returnTo);
    } catch (error) {
      console.error("Admin account permanent delete error:", error);
      return { error: "Could not permanently delete this account. Its customer record remains in trash; refresh and retry after checking the authentication connection." };
    }
  }

  return { error: "Unknown action." };
}

export default function AdminUserRoute() {
  const { adminUser, canEdit, returnTo, user } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  return <AdminPanelShell title="Account details" activeTab="users" account={{ name: adminUser.name || "Admin", detail: adminUser.email }}>
    <div className="admin-mobile-route admin-mobile-route--user-detail"><AdminUserDetails user={user} canEdit={canEdit} returnTo={returnTo} result={actionData} busy={navigation.state !== "idle"} pendingIntent={navigation.formData?.get("intent")?.toString()} /></div>
  </AdminPanelShell>;
}
