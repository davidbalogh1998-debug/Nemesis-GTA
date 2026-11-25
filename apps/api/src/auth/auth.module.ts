import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { config } from '../config/config';
@Global()
@Module({
  imports: [JwtModule.register({ global: true, secret: config.jwtSecret, signOptions: { algorithm: 'HS256', issuer: 'nemesis' }, verifyOptions: { algorithms: ['HS256'], issuer: 'nemesis' } })],
  controllers: [AuthController], providers: [AuthService], exports: [AuthService],
})
export class AuthModule {}
