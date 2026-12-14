-- Non-destructive migration adding System Admin role
ALTER TYPE "RoleCode" ADD VALUE IF NOT EXISTS 'ADMIN';
