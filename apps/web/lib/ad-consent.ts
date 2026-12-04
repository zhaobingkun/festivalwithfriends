export type AdConsentValues = {
  adStoragePurposeConsentStatus?: number;
  adUserDataPurposeConsentStatus?: number;
  adPersonalizationPurposeConsentStatus?: number;
};

export function permitsAdvertising(values: AdConsentValues | undefined, globalPrivacyControl: boolean) {
  // Google Privacy & messaging ConsentModePurposeStatusEnum.GRANTED.
  const granted = 1;
  return !globalPrivacyControl && values?.adStoragePurposeConsentStatus === granted &&
    values.adUserDataPurposeConsentStatus === granted && values.adPersonalizationPurposeConsentStatus === granted;
}
