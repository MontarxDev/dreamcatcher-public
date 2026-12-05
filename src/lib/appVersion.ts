import { version } from "../../package.json";

/** App version, single source of truth (package.json; kept in sync with tauri.conf.json). */
export const APP_VERSION: string = version;
