# REGIDESO dashboard controls

Deploy the backend and migration `20270175_regideso_integration.sql` before using these controls. Real UAT, provider credentials, approved source IPs and the running web/worker processes remain deployment requirements. This dashboard change enables no production route.

Unrestricted ADMIN and SUPER_ADMIN users configure the existing mapping at **Bills → Product/providers** (`/dashboard/bills/product-providers`). Choose the REGIDESO product and provider, select a province returned by the current environment, and choose CDF or USD as the **Invoice payment currency**. The saved value is the province acronym, not its UUID or name. Development sites are labeled simulated. A failed sites request offers a retry and retains the saved province, allowing unrelated mapping edits without clearing it.

Province and currency do not establish live purchase readiness. USD requires the provider's USD converted invoice balance. Customer wallet currency, fees and FX continue to use their existing configuration. Credentials and runtime flags have no dashboard editor.

An eligible REGIDESO transaction in manual review offers **Check REGIDESO payment** in its existing transaction details. It queues inquiries against the original reference; it does not submit another purchase. The numeric Fondeka transaction ID is sent to `/regideso/transactions/{id}/reconcile`.

A queued response is labeled pending, followed by at most four transaction reads. **Refresh status** performs another GET. A 409 reports that nothing was queued and refreshes the transaction; another check is disabled for 30 seconds. Errors and lost responses never cause an automatic POST retry. Closing the transaction cancels further automatic reads. The existing receipt and open investigation timeline refresh when appropriate.

REGIDESO transactions have no generic fulfillment retry or generic bill-refetch control. Product-scoped reporting users retain only their assigned read-only report pages, with no mapping or reconciliation access.
