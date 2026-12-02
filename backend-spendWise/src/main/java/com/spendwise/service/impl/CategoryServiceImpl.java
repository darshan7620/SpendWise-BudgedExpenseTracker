package com.spendwise.service.impl;

import com.spendwise.dto.CategoryRequest;
import com.spendwise.dto.CategoryResponse;
import com.spendwise.entity.Category;
import com.spendwise.entity.User;
import com.spendwise.exception.DuplicateResourceException;
import com.spendwise.exception.InvalidOperationException;
import com.spendwise.exception.ResourceNotFoundException;
import com.spendwise.mapper.CategoryMapper;
import com.spendwise.repository.CategoryRepository;
import com.spendwise.repository.TransactionRepository;
import com.spendwise.service.CategoryService;
import com.spendwise.service.LocalUserProvider;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * CRUD service for categories. Predefined categories (owner = null) remain
 * shared and immutable. With no login, all categories are visible; new ones
 * belong to the single local data owner.
 */
@Service
public class CategoryServiceImpl implements CategoryService {
    private final CategoryRepository categoryRepository;
    private final TransactionRepository transactionRepository;
    private final CategoryMapper mapper;
    private final LocalUserProvider localUserProvider;

    public CategoryServiceImpl(CategoryRepository categoryRepository,
                               TransactionRepository transactionRepository,
                               CategoryMapper mapper,
                               LocalUserProvider localUserProvider) {
        this.categoryRepository = categoryRepository;
        this.transactionRepository = transactionRepository;
        this.mapper = mapper;
        this.localUserProvider = localUserProvider;
    }

    @Override
    @Transactional(readOnly = true)
    public Page<CategoryResponse> getAll(Pageable pageable) {
        return categoryRepository.findAll(pageable).map(mapper::toResponse);
    }

    @Override
    @Transactional(readOnly = true)
    public CategoryResponse getById(Long id) {
        return categoryRepository.findById(id)
                .map(mapper::toResponse)
                .orElseThrow(() -> new ResourceNotFoundException("Category not found"));
    }

    @Override
    @Transactional
    public CategoryResponse create(CategoryRequest request) {
        User localUser = localUserProvider.getLocalUser();
        if (categoryRepository.findByCategoryNameAndOwnerUserIdAndType(
                request.getCategoryName(), localUser.getUserId(), request.getType()).isPresent()) {
            throw new DuplicateResourceException("Category already exists");
        }
        Category category = mapper.toEntity(request);
        category.setOwner(localUser);
        return mapper.toResponse(categoryRepository.save(category));
    }

    @Override
    @Transactional
    public CategoryResponse update(Long id, CategoryRequest request) {
        Category category = categoryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Category not found"));
        if (category.getOwner() == null) {
            throw new InvalidOperationException("Predefined categories cannot be modified");
        }
        Long ownerId = category.getOwner().getUserId();
        categoryRepository.findByCategoryNameAndOwnerUserIdAndType(request.getCategoryName(), ownerId, request.getType())
                .ifPresent(existing -> {
                    if (!existing.getCategoryId().equals(id)) {
                        throw new DuplicateResourceException("Category already exists");
                    }
                });
        mapper.updateEntity(request, category);
        return mapper.toResponse(categoryRepository.save(category));
    }

    @Override
    @Transactional
    public void delete(Long id) {
        Category category = categoryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Category not found"));
        if (category.getOwner() == null) {
            throw new InvalidOperationException("Predefined categories cannot be deleted");
        }
        if (!transactionRepository.findByCategoryCategoryId(id).isEmpty()) {
            throw new InvalidOperationException("Category is referenced by transactions");
        }
        categoryRepository.delete(category);
    }
}
