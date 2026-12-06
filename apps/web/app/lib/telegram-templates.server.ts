import type { DatabaseClient } from "@edicut/db/client";
import type { SupabaseRuntimeContext } from "../integrations/supabase/client.server";
import { getSiteSetting, getSiteSettings, saveSiteSetting } from "./site-settings.server";
import { TELEGRAM_TEMPLATE_EVENTS, TELEGRAM_TEMPLATE_KEYS, parseTelegramTemplate, type TelegramTemplate, type TelegramTemplateKey } from "./telegram-templates";

// One row per event lets administrators edit different templates independently.
const settingKey = (key: TelegramTemplateKey) => `telegram_template_${key}`;

function readTemplate(key: TelegramTemplateKey, raw?: string): TelegramTemplate {
  if (raw === undefined) return { ...TELEGRAM_TEMPLATE_EVENTS[key].defaultTemplate };
  const template = parseTelegramTemplate(key, JSON.parse(raw));
  if (!template) throw new Error("Invalid stored Telegram template.");
  return template;
}

export async function getTelegramTemplates(db: DatabaseClient, context?: SupabaseRuntimeContext) {
  const settings = await getSiteSettings(db, TELEGRAM_TEMPLATE_KEYS.map(settingKey), context, { failOnError: true });
  return Object.fromEntries(TELEGRAM_TEMPLATE_KEYS.map(key => [key, readTemplate(key, settings[settingKey(key)])])) as Record<TelegramTemplateKey, TelegramTemplate>;
}

export async function getTelegramTemplate(db: DatabaseClient, key: TelegramTemplateKey, context?: SupabaseRuntimeContext) {
  return readTemplate(key, await getSiteSetting(db, settingKey(key), context, { failOnError: true }));
}

export async function saveTelegramTemplate(db: DatabaseClient, key: TelegramTemplateKey, template: TelegramTemplate, context?: SupabaseRuntimeContext) {
  await saveSiteSetting(db, settingKey(key), JSON.stringify(template), context);
}
