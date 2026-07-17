import { Module } from '@nestjs/common';
import { ProxyModule } from '../proxy/proxy.module';
import { AuthController } from './auth.controller';
import { PatientController } from './patient.controller';
import { DoctorController } from './doctor.controller';
import { AppointmentController } from './appointment.controller';

@Module({
  imports: [ProxyModule],
  controllers: [
    AuthController,
    PatientController,
    DoctorController,
    AppointmentController,
  ],
})
export class RoutesModule {}
