import { admin } from './admin.js';
import { finance } from './finance.js';
import { fleet } from './fleet.js';
import type { Screen } from './kit.js';
import { purchasing } from './purchasing.js';
import { reports } from './reports.js';
import { sales } from './sales.js';
import { stock } from './stock.js';

export const screens: Screen[] = [...admin, ...sales, ...stock, ...purchasing, ...finance, ...fleet, ...reports];
