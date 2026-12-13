CREATE TABLE `admission_associates` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `associate_code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `phone` VARCHAR(15) NOT NULL DEFAULT '',
    `email` VARCHAR(254) NOT NULL DEFAULT '',
    `organization` VARCHAR(150) NOT NULL DEFAULT '',
    `city` VARCHAR(100) NOT NULL DEFAULT '',
    `discount_code` VARCHAR(32) NOT NULL DEFAULT '',
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `notes` TEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `admission_associates_associate_code_key`(`associate_code`),
    INDEX `admission_associates_is_active_idx`(`is_active`),
    INDEX `admission_associates_phone_idx`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `leads`
    ADD COLUMN `application_id` VARCHAR(64) NULL,
    ADD COLUMN `application_number` VARCHAR(32) NOT NULL DEFAULT '',
    ADD COLUMN `applied_via` VARCHAR(20) NOT NULL DEFAULT 'DIRECT',
    ADD COLUMN `admission_associate_id` INTEGER NULL,
    ADD COLUMN `payment_status` VARCHAR(30) NOT NULL DEFAULT '',
    ADD COLUMN `payment_reference` VARCHAR(64) NOT NULL DEFAULT '',
    ADD COLUMN `paid_at` DATETIME(3) NULL,
    ADD UNIQUE INDEX `leads_application_id_key`(`application_id`),
    ADD INDEX `leads_admission_associate_id_idx`(`admission_associate_id`),
    ADD INDEX `leads_applied_via_idx`(`applied_via`);

ALTER TABLE `leads`
    ADD CONSTRAINT `leads_admission_associate_id_fkey`
    FOREIGN KEY (`admission_associate_id`) REFERENCES `admission_associates`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;
