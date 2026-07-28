import { GET as dispatchWhatsAppMessages } from "@/app/api/cron/whatsapp/route";

export const runtime = "nodejs";
export const maxDuration = 60;

export const GET = dispatchWhatsAppMessages;
