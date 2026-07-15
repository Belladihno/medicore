export interface AppConfig {
  port: number;
  jwtSecret: string;
  authServiceUrl: string;
  patientServiceUrl: string;
  doctorServiceUrl: string;
  appointmentServiceUrl: string;
  notificationServiceUrl: string;
  recordsServiceUrl: string;
}

export default (): AppConfig => ({
  port: parseInt(process.env.PORT!, 10) || 3000,
  jwtSecret: process.env.JWT_SECRET!,
  authServiceUrl: process.env.AUTH_SERVICE_URL!,
  patientServiceUrl: process.env.PATIENT_SERVICE_URL!,
  doctorServiceUrl: process.env.DOCTOR_SERVICE_URL!,
  appointmentServiceUrl: process.env.APPOINTMENT_SERVICE_URL!,
  notificationServiceUrl: process.env.NOTIFICATION_SERVICE_URL!,
  recordsServiceUrl: process.env.RECORDS_SERVICE_URL!,
});
