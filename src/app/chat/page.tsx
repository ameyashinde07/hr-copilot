import { Nav } from '@/components/Nav';
import { Chat } from '@/components/Chat';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function ChatPage() {
  let employees: { employee_code: string; name: string; department: string }[] = [];
  try {
    employees = await sql`
      select employee_code, name, department from employees order by name
    `;
  } catch (error) {
    console.error('failed to load employees', error);
  }

  return (
    <div className="flex h-dvh flex-col">
      <Nav />
      <Chat
        employees={employees.map((employee) => ({
          code: employee.employee_code,
          name: employee.name,
          department: employee.department,
        }))}
      />
    </div>
  );
}
