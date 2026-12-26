import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useState } from "react";
import { appTitle } from "../../lib/appName";
import { getAppPaths } from "../../lib/appPaths";
import { LicensesDialog } from "./licenses/LicensesDialog";
import { SettingRow, settingButton } from "./SettingRow";

/** Pengaturan > Tentang: the app's name and version, and the third-party licenses. */
export function AboutSection() {
  const [about, setAbout] = useState<{ title: string; version: string } | null>(null);
  const [licensesOpen, setLicensesOpen] = useState(false);
  useEffect(() => {
    let current = true;
    Promise.all([getAppPaths(), getVersion()]).then(
      ([paths, version]) => current && setAbout({ title: appTitle(paths.profile), version }),
      (err: unknown) => console.error("App version not known", err),
    );
    return () => {
      current = false;
    };
  }, []);
  return (
    <>
      <div className="flex min-h-9 flex-col">
        {about && (
          <>
            <span className="text-body font-medium">{about.title}</span>
            <span className="text-caption text-muted">Versi {about.version}</span>
          </>
        )}
      </div>
      <SettingRow
        label="Lisensi pihak ketiga"
        description="Font, library, dan paket yang dipakai app ini, dengan teks lisensinya. Bisa dibaca offline."
      >
        <button type="button" className={settingButton} onClick={() => setLicensesOpen(true)}>
          Lihat lisensi
        </button>
      </SettingRow>
      {licensesOpen && <LicensesDialog onClose={() => setLicensesOpen(false)} />}
    </>
  );
}
