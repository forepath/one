/**
 * Packages that only work when the application and all contributors use the same copy. `@nestjs/` stands for all of a
 * scope. Contributor packages do not contain them.
 */
export const SHARED_BACKEND_PACKAGES: readonly string[] = [
  '@nestjs/',
  'bullmq',
  'class-transformer',
  'class-validator',
  'reflect-metadata',
  'rxjs',
  'typeorm',
];

/** Libraries of this repository, for example `@forepath/shared/backend/util-access`. The application has them. */
export const HOST_LIBRARY_NAME = /^@forepath\/[a-z-]+\/[a-z-]+\/[a-z0-9/-]+$/;

/** Like {@link SHARED_BACKEND_PACKAGES} for the console parts. Consoles hand them out, see {@link SHARED_MODULES_SLOT}. */
export const SHARED_CONSOLE_PACKAGES: readonly string[] = [
  '@angular/common',
  '@angular/common/http',
  '@angular/core',
  '@angular/core/rxjs-interop',
  '@angular/forms',
  '@angular/platform-browser',
  '@angular/router',
  '@ngrx/effects',
  '@ngrx/store',
  'rxjs',
  'rxjs/operators',
];

/** Name of the global object with the modules that a console shares with the console parts of packages, by import name. */
export const SHARED_MODULES_SLOT = 'forepath.shared-modules';
