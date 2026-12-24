// @ts-check
// Namen der Feiertage (IDs aus lib/pulse-econ.js localHolidays); eigene Datei, damit auch die Prognose sie ohne app-calib.js nutzt
import { t } from './i18n.js';

export const HOL_NAME = { newYear: () => t('app.newYearSDay'), epiphany: () => t('app.epiphany'), womensDay: () => t('app.womenSDay'), goodFriday: () => t('app.goodFriday'), easterSunday: () => t('app.easterSunday'),
  easterMonday: () => t('app.easterMonday'), labourDay: () => t('app.labourDay'), ascension: () => t('app.ascensionDay'), whitSunday: () => t('app.whitSunday'), whitMonday: () => t('app.whitMonday'),
  corpusChristi: () => t('app.corpusChristi'), assumption: () => t('app.assumptionDay'), childrensDay: () => t('app.worldChildrenSDay'), unity: () => t('app.germanUnityDay'), reformation: () => t('app.reformationDay'),
  allSaints: () => t('app.allSaintsDay'), repentance: () => t('app.dayOfRepentanceAndPrayer'), christmas: () => t('app.christmasDay'), boxingDay: () => t('app.boxingDay') };
