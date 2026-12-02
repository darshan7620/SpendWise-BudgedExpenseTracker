package com.spendwise.service.impl;

import com.spendwise.dto.SavingsGoalProgressRequest;
import com.spendwise.dto.SavingsGoalRequest;
import com.spendwise.dto.SavingsGoalResponse;
import com.spendwise.entity.GoalStatus;
import com.spendwise.entity.SavingsGoal;
import com.spendwise.entity.User;
import com.spendwise.exception.BadRequestException;
import com.spendwise.exception.ResourceNotFoundException;
import com.spendwise.mapper.SavingsGoalMapper;
import com.spendwise.repository.SavingsGoalRepository;
import com.spendwise.service.LocalUserProvider;
import com.spendwise.service.SavingsGoalService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.stream.Collectors;

/**
 * CRUD service for savings goals. Existing goals remain visible and editable;
 * new goals are assigned to the single local data owner. Goal validation and
 * progress rules are unchanged.
 */
@Service
public class SavingsGoalServiceImpl implements SavingsGoalService {
    private final SavingsGoalRepository savingsGoalRepository;
    private final SavingsGoalMapper mapper;
    private final LocalUserProvider localUserProvider;

    public SavingsGoalServiceImpl(SavingsGoalRepository savingsGoalRepository,
                                  SavingsGoalMapper mapper,
                                  LocalUserProvider localUserProvider) {
        this.savingsGoalRepository = savingsGoalRepository;
        this.mapper = mapper;
        this.localUserProvider = localUserProvider;
    }

    @Override
    @Transactional(readOnly = true)
    public List<SavingsGoalResponse> getAll() {
        return savingsGoalRepository.findAll().stream()
                .map(mapper::toResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public SavingsGoalResponse getById(Long id) {
        return savingsGoalRepository.findById(id)
                .map(mapper::toResponse)
                .orElseThrow(() -> new ResourceNotFoundException("Savings goal not found"));
    }

    @Override
    @Transactional
    public SavingsGoalResponse create(SavingsGoalRequest request) {
        User localUser = localUserProvider.getLocalUser();
        SavingsGoal goal = mapper.toEntity(request);
        if (goal.getCurrentAmount().compareTo(goal.getTargetAmount()) > 0) {
            goal.setCurrentAmount(goal.getTargetAmount());
            goal.setStatus(GoalStatus.COMPLETED);
        }
        goal.setUser(localUser);
        return mapper.toResponse(savingsGoalRepository.save(goal));
    }

    @Override
    @Transactional
    public SavingsGoalResponse update(Long id, SavingsGoalRequest request) {
        SavingsGoal goal = savingsGoalRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Savings goal not found"));
        mapper.updateEntity(request, goal);
        if (goal.getCurrentAmount().compareTo(goal.getTargetAmount()) >= 0) {
            goal.setCurrentAmount(goal.getTargetAmount());
            goal.setStatus(GoalStatus.COMPLETED);
        } else if (goal.getStatus() == GoalStatus.CANCELLED) {
            throw new BadRequestException("Cannot modify cancelled goal without explicit operation");
        } else {
            goal.setStatus(GoalStatus.IN_PROGRESS);
        }
        return mapper.toResponse(savingsGoalRepository.save(goal));
    }

    @Override
    @Transactional
    public SavingsGoalResponse updateProgress(Long id, SavingsGoalProgressRequest request) {
        SavingsGoal goal = savingsGoalRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Savings goal not found"));
        if (goal.getStatus() == GoalStatus.CANCELLED) {
            throw new BadRequestException("Cannot update progress on cancelled goal");
        }
        BigDecimal newAmount = goal.getCurrentAmount().add(request.getAmountToAdd());
        if (newAmount.compareTo(goal.getTargetAmount()) >= 0) {
            goal.setCurrentAmount(goal.getTargetAmount());
            goal.setStatus(GoalStatus.COMPLETED);
        } else {
            goal.setCurrentAmount(newAmount);
            goal.setStatus(GoalStatus.IN_PROGRESS);
        }
        return mapper.toResponse(savingsGoalRepository.save(goal));
    }

    @Override
    @Transactional
    public void delete(Long id) {
        SavingsGoal goal = savingsGoalRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Savings goal not found"));
        savingsGoalRepository.delete(goal);
    }
}
