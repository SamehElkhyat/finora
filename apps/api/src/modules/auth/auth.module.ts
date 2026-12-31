import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AppConfig } from '../../common/config.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MailService } from './mail.service.js';

@Module({
  imports: [JwtModule.registerAsync({
    inject: [AppConfig],
    useFactory: (config: AppConfig) => ({ secret: config.env.JWT_ACCESS_SECRET, signOptions: { algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } }),
  })],
  controllers: [AuthController], providers: [AuthService, MailService], exports: [AuthService],
})
export class AuthModule {}
