import type { NextRequest } from "next/server";
import { comeBack } from "@/lib/linkMailbox";

export const GET = (req: NextRequest) => comeBack("OUTLOOK", req);
