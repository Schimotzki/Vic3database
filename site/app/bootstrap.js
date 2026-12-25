init().catch((error) => {
  console.error(error);
  document?.documentElement?.removeAttribute("data-i18n-pending");
  document?.documentElement?.removeAttribute("data-initial-non-home");
  setOptionalText(els.metaLine, t("ui.datasetLoadFailed", { message: error?.message || String(error) }));
  setOptionalText(els.countryList, t("ui.datasetLoadFailed", { message: error?.message || String(error) }));
});
