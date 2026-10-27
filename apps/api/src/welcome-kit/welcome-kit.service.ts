import { Injectable, NotFoundException } from '@nestjs/common';
import { UserRole } from '@aurus/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class WelcomeKitService {
  private readonly allRoles: UserRole[] = [
    'ADMIN',
    'SOLICITOR',
    'FUND_MANAGER',
    'MARKETING',
  ];

  constructor(private prisma: PrismaService) {}

  async getTemplateByRole(role: UserRole) {
    const template = await this.prisma.welcomeKitTemplate.findUnique({
      where: { role },
    });

    if (!template) {
      // Fallback to default content if no template exists
      return this.getDefaultTemplate(role);
    }

    return template;
  }

  async getAllTemplates() {
    const templates = await this.prisma.welcomeKitTemplate.findMany();
    // Fill in missing roles with defaults for the admin UI
    const result = this.allRoles.map((role) => {
      const existing = templates.find((t) => t.role === role);
      return existing || { ...this.getDefaultTemplate(role), isDefault: true };
    });
    return result;
  }

  async updateTemplate(
    role: UserRole,
    data: { title: string; focus: string; iconName: string; tasks: string[] },
  ) {
    return this.prisma.welcomeKitTemplate.upsert({
      where: { role },
      create: {
        role,
        title: data.title,
        focus: data.focus,
        iconName: data.iconName,
        tasks: data.tasks,
      },
      update: {
        title: data.title,
        focus: data.focus,
        iconName: data.iconName,
        tasks: data.tasks,
      },
    });
  }

  private getDefaultTemplate(role: UserRole) {
    switch (role) {
      case 'MARKETING':
        return {
          role,
          title: 'Marketing Specialist',
          focus: 'Growth & Onboarding',
          iconName: 'Search',
          tasks: [
            'Onboard new investors and guide them through the initial steps.',
            'Track invitation links and follow up with pending signups.',
            'Assist in verifying basic profile details for investors.',
          ],
        };
      case 'SOLICITOR':
        return {
          role,
          title: 'Conveyance Solicitor',
          focus: 'Compliance & Legal Review',
          iconName: 'ClipboardCheck',
          tasks: [
            'Verify KYC/AML documentation for all assigned investors.',
            'Manage engagement letters and legal contracts.',
            'Review subscription documents before fund committal.',
          ],
        };
      case 'FUND_MANAGER':
        return {
          role,
          title: 'Fund Manager',
          focus: 'Fund Operations & Deployment',
          iconName: 'TrendingUp',
          tasks: [
            'Monitor the overall investor pipeline and capital commitments.',
            'Confirm fund receipt and approve investor participation.',
            'Manage high-level reporting and fund performance visibility.',
          ],
        };
      case 'ADMIN':
        return {
          role,
          title: 'System Administrator',
          focus: 'Platform Governance',
          iconName: 'Settings',
          tasks: [
            'Manage user roles and system-wide configurations.',
            'Oversee security audit trails and platform logs.',
            'Publish quarterly and annual fund reports.',
          ],
        };
      default:
        return {
          role,
          title: 'Team member',
          focus: 'Portal Operations',
          iconName: 'Briefcase',
          tasks: [
            'Manage investor data and documentation.',
            'Coordinate with other team members on the platform.',
            'Maintain strict compliance and security standards.',
          ],
        };
    }
  }
}
