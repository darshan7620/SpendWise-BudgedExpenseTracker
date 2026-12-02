package com.spendwise.service;

import com.spendwise.entity.User;

/**
 * Supplies the single local user that owns records created by this
 * authentication-free development/demo application.
 *
 * <p>This is a data-owner lookup, not authentication. Existing records owned by
 * other user rows remain readable and editable so no financial data is hidden
 * or rewritten.</p>
 */
public interface LocalUserProvider {
    String LOCAL_EMAIL = "local@spendwise.local";
    String LOCAL_FULL_NAME = "Local User";

    User getLocalUser();

    Long getLocalUserId();
}
