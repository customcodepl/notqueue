// Allowed: app → application, core, i18n and ui.
import { useCase } from "../application/use-case";
import { now } from "../core/clock";
import { t } from "../i18n/messages";
import { button } from "../ui/button";

export const page = [useCase, now, t, button];
