import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { Project } from '@/types';

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  try {
    const body = await request.json();
    const supabase = createClient();

    const { data, error } = await supabase
      .from('projects')
      .update({
        name: body.name,
        client_id: body.client_id,
        description: body.description,
        status: body.status
      })
      .eq('id', params.id)
      .select();

    if (error) {
      console.error("Supabase PUT Error:", error);
      return NextResponse.json({ error: 'Failed to update project' }, { status: 500 });
    }
    
    if (!data || data.length === 0) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    return NextResponse.json({ project: data[0] }, { status: 200 });
  } catch (error: any) {
    console.error("PUT Exception:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const supabase = createClient();
    const { error } = await supabase
      .from('projects')
      .delete()
      .eq('id', params.id);

    if (error) {
      console.error("Supabase DELETE Error:", error);
      return NextResponse.json({ error: 'Failed to delete project' }, { status: 500 });
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error("DELETE Exception:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
