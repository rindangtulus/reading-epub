declare module "virtual:third-party-licenses" {
  const licenses: import("../features/settings/licenses/licenseList").LicenseList;
  export default licenses;
}
