package com.rashanwala.app;

import com.google.androidbrowserhelper.locationdelegation.LocationDelegationExtraCommandHandler;
import com.google.androidbrowserhelper.trusted.DelegationService;

/** Shows the site's alerts and gives its location under this app's name. Alerts are already handled by the library. */
public class Phone extends DelegationService {
  public Phone() { registerExtraCommandHandler(new LocationDelegationExtraCommandHandler()); }
}
