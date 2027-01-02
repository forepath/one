# decabill-backend-list-included-addons

The add-ons that our images of the billing manager contain. The billing manager itself never imports this list: its build puts it in the place of `included-addons.ts` while this library exists. Without it, the billing manager starts without add-ons.
