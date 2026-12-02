package com.spendwise.service.impl;

import com.spendwise.entity.User;
import com.spendwise.repository.UserRepository;
import com.spendwise.service.LocalUserProvider;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Lazily ensures one local data-owner row exists. It never updates or deletes
 * existing users, so pre-existing financial records keep their references.
 */
@Service
public class LocalUserProviderImpl implements LocalUserProvider {

    private final UserRepository userRepository;

    public LocalUserProviderImpl(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    @Transactional
    public User getLocalUser() {
        return userRepository.findByEmail(LOCAL_EMAIL).orElseGet(this::createLocalUser);
    }

    @Override
    @Transactional
    public Long getLocalUserId() {
        return getLocalUser().getUserId();
    }

    private User createLocalUser() {
        User user = new User();
        user.setEmail(LOCAL_EMAIL);
        user.setFullName(LOCAL_FULL_NAME);
        try {
            return userRepository.saveAndFlush(user);
        } catch (DataIntegrityViolationException ex) {
            // Another concurrent request may have created it first.
            return userRepository.findByEmail(LOCAL_EMAIL)
                    .orElseThrow(() -> ex);
        }
    }
}
