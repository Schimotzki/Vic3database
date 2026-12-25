function relatedCountriesHtml(row) {
  const tags = [...new Set(row?.country_scope || [])].filter((tag) => byTag.has(tag));
  if (!tags.length) return "";
  return `<section class="content-related-countries">
    <h3>${escapeHtml(t("board.content.relatedCountries"))}</h3>
    <div class="content-related-country-list">${tags.map(relatedCountryLinkHtml).join("")}</div>
  </section>`;
}

function relatedCountryLinkHtml(tag) {
  const country = byTag.get(tag);
  if (!country) return "";
  const label = entityText(country) || tag;
  const href = typeof buildAppUrl === "function" ? buildAppUrl(`/country/${encodeURIComponent(tag)}`) : `#/country/${encodeURIComponent(tag)}`;
  return `<a class="pill concept-pill content-related-country" data-concept-kind="country" data-concept-key="${escapeHtml(tag)}" data-concept-label="${escapeHtml(label)}" data-related-country="${escapeHtml(tag)}" href="${escapeHtml(href)}">${countryPillInnerHtml(tag, label)}</a>`;
}

function countryFlavorContentHtml(tag) {
  const bucket = contentByCountry?.[tag];
  if (!bucket) return "";
  const sections = [
    countryContentSectionHtml("journal", bucket.journals, journalEntries, journalId, (row) => journalText(row, "name", journalId(row)), (row) => journalGroupName(journalGroup(row))),
    countryContentSectionHtml("event", bucket.events, events, (row) => row.key || row.id, (row) => eventText(row, "title", row.key || row.id), (row) => eventGroupTitle(row)),
    countryContentSectionHtml("decision", bucket.decisions, decisions, decisionId, (row) => decisionText(row, "name", decisionId(row)), (row) => decisionGroupLabel(row)),
  ];
  const total = (bucket.journals?.length || 0) + (bucket.events?.length || 0) + (bucket.decisions?.length || 0);
  if (!total) return "";
  return `<section class="country-flavor-content">
    <h3>${escapeHtml(t("board.country.flavorContent"))}</h3>
    <div class="country-flavor-content-counts">${contentCountPill("journals", bucket.journals)}${contentCountPill("events", bucket.events)}${contentCountPill("decisions", bucket.decisions)}</div>
    <div class="country-flavor-content-sections">${sections.join("")}</div>
  </section>`;
}

function contentCountPill(kind, ids) {
  return `<span class="country-content-count">${escapeHtml(t(`board.country.flavorContent.${kind}`))}<strong>${localizedNumber(ids?.length || 0)}</strong></span>`;
}

function countryContentSectionHtml(kind, ids, rows, idOf, titleOf, groupOf, open = false) {
  const wanted = new Set(ids || []);
  const visible = rows.filter((row) => wanted.has(idOf(row))).sort((left, right) => {
    const groupOrder = String(groupOf(left) || "").localeCompare(String(groupOf(right) || ""), undefined, { numeric: true, sensitivity: "base" });
    return groupOrder || String(idOf(left)).localeCompare(String(idOf(right)), undefined, { numeric: true, sensitivity: "base" });
  });
  return `<details class="country-content-section" data-country-content-kind="${escapeHtml(kind)}"${open ? " open" : ""}>
    <summary><span>${escapeHtml(t(`board.country.flavorContent.${kind}s`))}</span><strong>${localizedNumber(visible.length)}</strong></summary>
    <div class="country-content-list">${visible.map((row) => countryContentLinkHtml(kind, row, idOf, titleOf, groupOf)).join("") || `<p class="empty">${escapeHtml(t("board.country.flavorContent.empty"))}</p>`}</div>
  </details>`;
}

function countryContentLinkHtml(kind, row, idOf, titleOf, groupOf) {
  const id = idOf(row);
  const href = typeof buildAppUrl === "function" ? buildAppUrl(`/${kind}/${encodeURIComponent(id)}`) : `#/${kind}/${encodeURIComponent(id)}`;
  return `<a class="country-content-link" data-country-content-link data-country-content-id="${escapeHtml(id)}" href="${escapeHtml(href)}">
    <strong>${readableContentHtml(titleOf(row) || id)}</strong>
    <span class="country-content-link-meta"><code>${escapeHtml(id)}</code><span>${readableContentHtml(groupOf(row) || "")}</span>${countryContentChangeBadge(row)}</span>
  </a>`;
}

function countryContentChangeBadge(row) {
  if (!standaloneSiteConfig) return "";
  if (row?.vc_change_kind === "added") return `<span class="event-marker vc-change-added">${escapeHtml(t("board.vcChange.added"))}</span>`;
  if (row?.vc_change_kind === "adjusted") return `<span class="event-marker vc-change-adjusted">${escapeHtml(t("board.vcChange.adjusted"))}</span>`;
  return "";
}
